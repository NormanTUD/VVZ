const { test, expect } = require('../fixtures');
const { meta, assertNoPhpFailure, handlePrivacy, login } = require('../helpers');

test.describe('Öffentlich ohne Login', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('falscher Login und korrekter Login', async ({ page }) => {
		await page.goto('/admin', { waitUntil: 'domcontentloaded' });
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			page.evaluate(() => {
				window.VVZ_E2E.fill('input[name="username"]', 'Admin');
				window.VVZ_E2E.fill('input[name="password"]', 'falsches-passwort');
				window.VVZ_E2E.click('input[value="Anmelden"]');
			})
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		expect(await page.locator('body').innerText()).toMatch(/Benutzername oder Passwort falsch/i);
		await login(page);
		await handlePrivacy(page);
		expect(await page.locator('a[href="logout.php"]').count()).toBeGreaterThan(0);
	});

	test('alle öffentlichen Seiten laden ohne PHP-Fehler', async ({ page }) => {
		for (const path of ['/startseite', '/faq', '/docs', '/kontakt', '/impressum', '/zeitraster', '/api']) {
			const resp = await page.goto(path, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			const loaded = await page.evaluate(() => !!window.VVZ_E2E);
			expect(loaded, `E2E test mode JS on ${path}`).toBe(true);
		}
	});

	test('Startseite: Suche, Filter und Teilen/QR', async ({ page, context }) => {
		await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
		const resp = await page.goto('/startseite', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const search = page.locator('#filter_vltitel');
		await expect(search).toBeVisible();
		await page.evaluate((term) => window.VVZ_E2E.search(term), meta.fake.veranstaltungName);
		expect(await search.inputValue()).toBe(meta.fake.veranstaltungName);
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded' }).catch(() => null),
			search.press('Enter')
		]);
		await assertNoPhpFailure(page);
		expect(await page.locator('body').innerText()).toContain(meta.fake.veranstaltungName);
		const sharePanel = page.locator('.share_panel, [class*="share"]').filter({ has: page.locator('.share_copy_button') }).first();
		if (await sharePanel.count()) {
			const copyBtn = page.locator('.share_copy_button').first();
			if (await copyBtn.isVisible().catch(() => false)) {
				await page.evaluate(() => window.VVZ_E2E.click('.share_copy_button'));
				const actions = await page.evaluate(() => window.__VVZ_E2E_ACTIONS.length);
				expect(actions).toBeGreaterThan(0);
			}
		}
	});

	test('Veranstaltungsdetails, ICS, Manifest, Service Worker', async ({ page, request }) => {
		const eventId = meta.fake.veranstaltungId;
		const resp = await page.goto(`/startseite?veranstaltung=${eventId}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const text = await page.locator('body').innerText();
		expect(text).toContain(meta.fake.veranstaltungName);
		const stats = await page.evaluate(() => window.VVZ_E2E.exerciseControls());
		expect(stats.clicked).toBe(stats.fields);

		const ics = await request.get(`/ical.php?veranstaltung=${eventId}&download=1`);
		expect(ics.ok()).toBeTruthy();
		expect((await ics.headers())['content-type'] || '').toContain('text/calendar');
		const icsBody = await ics.text();
		expect(icsBody).toContain('BEGIN:VCALENDAR');
		expect(icsBody).toContain('BEGIN:VEVENT');

		const manifest = await request.get('/manifest.webmanifest');
		expect(manifest.ok()).toBeTruthy();
		expect(await manifest.text()).toContain('Vorlesungsverzeichnis');
		const sw = await request.get('/sw.js');
		expect(sw.ok()).toBeTruthy();
		expect(await sw.text()).toContain('addEventListener');
		const offline = await request.get('/offline.html');
		expect(offline.ok()).toBeTruthy();
	});
});

test.describe('Angemeldete Admin-Features', () => {
	test('Dashboard, Shortcuts und Links anklicken', async ({ page }) => {
		const resp = await page.goto('/admin', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const text = await page.locator('body').innerText();
		expect(text).toMatch(/Willkommen|Administration|Shortcuts/i);
		const links = await page.locator('a[href]').evaluateAll((as) => as.length);
		expect(links).toBeGreaterThan(0);
		const stats = await page.evaluate(() => window.VVZ_E2E.exerciseControls());
		expect(stats.clicked).toBe(stats.fields);
	});
});
