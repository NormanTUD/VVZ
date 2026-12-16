const { test, expect } = require('../../fixtures');
const { meta, gotoAdminPage, assertNoPhpFailure, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1/v/fakeuni/';

test.describe('Sicherheits-Hardening und Zugriffsschutz', () => {
	test('Security-Header sind auf öffentlichen und Admin-Antworten gesetzt', async ({ request }) => {
		for (const path of ['startseite', 'admin']) {
			const resp = await request.get(path);
			expect(resp.status()).toBeLessThan(500);
			const h = resp.headers();
			expect(h['x-content-type-options'], `${path}: X-Content-Type-Options`).toBe('nosniff');
			expect(h['x-frame-options'], `${path}: X-Frame-Options`).toBe('SAMEORIGIN');
			expect(h['referrer-policy'], `${path}: Referrer-Policy`).toBe('strict-origin-when-cross-origin');
			expect(h['permissions-policy'], `${path}: Permissions-Policy`).toContain('geolocation=()');
		}
	});

	test('Login-Cookie ist HttpOnly/SameSite und Logout invalidiert die Sitzung', async ({ browser }) => {
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const p = await ctx.newPage();
		try {
			await p.goto('admin', { waitUntil: 'domcontentloaded' });
			const responsePromise = p.waitForResponse((r) => r.request().method() === 'POST' && /\/admin(\?|$)/.test(r.url()));
			await Promise.all([
				responsePromise,
				(async () => {
					await p.locator('input[name="username"]').fill(meta.credentials.username);
					await p.locator('input[name="password"]').fill(meta.credentials.password);
					await p.locator('input[value="Anmelden"]').click();
				})()
			]);
			const response = await responsePromise;
			const setCookie = response.headers()['set-cookie'] || '';
			expect(setCookie, 'Set-Cookie-Header fehlt beim Login').toMatch(/session_id=/i);
			expect(setCookie, 'Session-Cookie ist nicht HttpOnly').toMatch(/HttpOnly/i);
			expect(setCookie, 'Session-Cookie hat kein SameSite=Lax').toMatch(/SameSite=Lax/i);
			await p.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(p);
			expect(await p.locator('a[href="logout.php"]').count()).toBeGreaterThan(0);

			await p.goto('logout.php', { waitUntil: 'domcontentloaded' });
			await p.goto('admin', { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(p);
			expect(await p.locator('a[href="logout.php"]').count(), 'Nach Logout noch eingeloggt').toBe(0);
			expect(await p.locator('input[name="password"]').count(), 'Login-Formular nach Logout fehlt').toBeGreaterThan(0);
		} finally {
			await ctx.close();
		}
	});

	test('Unauthentifizierter POST darf keine Daten anlegen; direkte pages-Datei geschützt', async ({ browser }) => {
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const p = await ctx.newPage();
		const marker = `E2E Unauth ${Date.now().toString(36)}`;
		try {
			const req = ctx.request;
			const resp = await req.post('admin?page=4', {
				form: { create_gebaeude: '1', new_gebaeude_name: marker, new_abkuerzung: `U${Date.now().toString(36).toUpperCase()}`.slice(0, 9) },
				maxRedirects: 0,
				failOnStatusCode: false
			});
			expect(resp.status(), 'Unauth-POST darf keinen Serverfehler auslösen').toBeLessThan(500);
			const body = await resp.text().catch(() => '');
			expect(body).not.toMatch(/Fatal error|Warning:|Undefined array|mysqli_sql_exception/i);
			expect(dbLookup('gebaeude', { name: marker }).length, 'Unauth-POST hat Gebäude angelegt').toBe(0);

			const direct = await p.goto('pages/welcome.php', { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(p, direct);
			const text = await p.locator('body').innerText().catch(() => '');
			expect(text).not.toMatch(/Abmelden|Passwort ändern|Willkommen, Admin/i);
			expect(await p.locator('a[href="logout.php"]').count()).toBe(0);
		} finally {
			await ctx.close();
		}
	});

	test('Logo-Upload lehnt ausführbare/ungültige Dateien ab', async ({ page }) => {
		test.setTimeout(120000);
		await gotoAdminPage(page, 'anpassen.php');
		const form = page.locator('form:has(input[name="neues_logo"])').first();
		expect(await form.count()).toBeGreaterThan(0);
		await form.locator('input[name="neues_logo"]').setInputFiles({
			name: 'evil.php',
			mimeType: 'application/x-php',
			buffer: Buffer.from('<?php echo "pwn"; ?>')
		});
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			form.locator('input[name="submit"], input[type="submit"]').first().click()
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page, null, { allowAlerts: true });
		const text = await page.locator('body').innerText().catch(() => '');
		expect(text).toMatch(/kein Bild|kein bild|größer als/i);
		expect(text).not.toContain('pwn');
		expect(await page.evaluate(() => window.__xss)).toBeUndefined();
	});
});
