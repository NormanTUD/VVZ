const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbLookup } = require('../../helpers');

test.describe('Frontend-Sicherheit', () => {
	test('XSS-Payloads in Such-/Filter-/Detailparametern werden nicht ausgeführt', async ({ page }) => {
		test.setTimeout(180000);
		const payloads = [
			`<script>window.__xss=1</script>`,
			`"><img src=x onerror="window.__xss=1">`,
			`'><svg/onload="window.__xss=1">`,
			`javascript:window.__xss=1`
		];
		const fields = ['vltitel', 'studiengang', 'dozent', 'gebaeude', 'veranstaltung'];
		for (const field of fields) {
			for (const payload of payloads) {
				const resp = await page.goto(`startseite?${encodeURIComponent(field)}=${encodeURIComponent(payload)}`, { waitUntil: 'domcontentloaded' });
				await assertNoPhpFailure(page, resp);
				expect(await page.evaluate(() => window.__xss)).toBeUndefined();
				expect(await page.locator('img[src="x"], svg[onload]').count()).toBe(0);
				const hasInjectedScript = await page.evaluate(() => Array.from(document.scripts).some((s) => (s.textContent || '').includes('window.__xss=1')));
				expect(hasInjectedScript, `XSS-Payload wurde als Script eingebunden (${field})`).toBe(false);
			}
		}
	});

	test('Tests-/Daten-Verzeichnisse sind nicht auflistbar oder ausführbar', async ({ request }) => {
		for (const path of ['.git/config', 'tests/', 'tests/e2e/', 'testsuite.php', 'testing.php', 'data/', 'pages/']) {
			const resp = await request.get(path);
			const text = await resp.text().catch(() => '');
			expect(resp.status(), `Verzeichnis ${path} darf nicht offen sein`).not.toBe(200);
			expect(text).not.toMatch(/Index of \//i);
		}
	});

	test('Geschützte Admin-Seite ohne Login zeigt keine Verwaltungsdaten', async ({ browser }) => {
		const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1/v/fakeuni/', storageState: { cookies: [], origins: [] } });
		const p = await ctx.newPage();
		try {
			const resp = await p.goto('admin?page=1', { waitUntil: 'domcontentloaded' });
			expect(resp ? resp.status() : 200).toBeLessThan(500);
			const text = await p.locator('body').innerText().catch(() => '');
			expect(text).not.toMatch(/Abmelden|Passwort ändern/i);
			expect(await p.locator('a[href="logout.php"]').count()).toBe(0);
			expect(await p.locator('input[name="password"]').count()).toBeGreaterThan(0);
		} finally {
			await ctx.close();
		}
	});

	test('Path-Traversal- und Datei-Parameter lesen keine Dateien aus', async ({ page }) => {
		const payloads = ['../../../../etc/passwd', '..%2f..%2f..%2fetc%2fpasswd', '/etc/passwd', '....//....//etc/passwd'];
		for (const p of payloads) {
			let resp = await page.goto(`startseite?veranstaltung=${encodeURIComponent(p)}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			expect(await page.locator('body').innerText()).not.toContain('root:x:0:0');
			resp = await page.goto(`startseite?vltitel=${encodeURIComponent(p)}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			expect(await page.locator('body').innerText()).not.toContain('root:x:0:0');
			resp = await page.goto(`admin?page=${encodeURIComponent(p)}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			expect(await page.locator('body').innerText()).not.toContain('root:x:0:0');
		}
	});

	test('API ohne gültigen Auth-Code leakt keine Daten; search escaped Wildcards', async ({ request }) => {
		const bad = await request.get(`api.php?auth_code=${encodeURIComponent('invalid-' + Date.now())}&gebaeude_liste=1`);
		expect(bad.status()).toBeLessThan(500);
		const badText = await bad.text();
		expect(badText).not.toMatch(/Fatal error|Warning:|mysqli_sql_exception|Stack trace/i);
		expect(badText).not.toContain('E2E-CODE');
		expect(badText).not.toContain('e2e@example.org');
		const wildcard = await request.get(`search.php?term=${encodeURIComponent('%')}`);
		expect(wildcard.status()).toBeLessThan(500);
		const wildBody = await wildcard.text();
		expect(wildBody).not.toMatch(/Fatal error|Warning:|mysqli_sql_exception|Stack trace/i);
		expect(wildBody).not.toContain('E2E Veranstaltung');
	});

	test('Vom Backend angelegte reale Veranstaltung ist im Frontend sichtbar', async ({ page, request }) => {
		const realName = 'E2E Real Veranstaltung Frontend EDIT';
		const rows = dbLookup('veranstaltung', { name: realName }).length ? dbLookup('veranstaltung', { name: realName }) : dbLookup('veranstaltung', { name: 'E2E Real Veranstaltung Frontend' });
		const event = rows.length ? rows[0] : { id: meta.fake.veranstaltungId, name: meta.fake.veranstaltungName, semester_id: meta.fake.semesterId, institut_id: meta.fake.instituteId };
		const sem = event.semester_id || meta.fake.semesterId;
		const inst = event.institut_id || meta.fake.instituteId;
		const filterUrl = `startseite?studiengang=alle&semester=${encodeURIComponent(sem)}&institut=${encodeURIComponent(inst)}&vltitel=${encodeURIComponent(event.name)}`;
		const resp = await page.goto(filterUrl, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		expect(await page.locator('body').innerText(), `Veranstaltung "${event.name}" fehlt in gefilterter Startseite: ${filterUrl}`).toContain(event.name);
		const detail = await page.goto(`startseite?veranstaltung=${event.id}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, detail);
		expect(await page.locator('body').innerText()).toContain(event.name);
		const ics = await request.get(`ical.php?veranstaltung=${event.id}&download=1`);
		expect(ics.ok()).toBeTruthy();
		expect((await ics.headers())['content-type'] || '').toContain('text/calendar');
		expect(await ics.text()).toContain('BEGIN:VEVENT');
	});
});
