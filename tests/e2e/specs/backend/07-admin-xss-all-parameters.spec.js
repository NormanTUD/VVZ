const { test, expect } = require('../../fixtures');
const { pages, meta, byFile, gotoAdminPage, assertNoPhpFailure, dbLookup, dbQuery, confirmDeletionIfNeeded } = require('../../helpers');

const XSS_PAYLOADS = [
	`<script>window.__xss=1</script>`,
	`"><img src=x onerror="window.__xss=1">`,
	`'><svg/onload="window.__xss=1">`,
	`javascript:window.__xss=1`
];

async function assertNoXssExecution(page, context) {
	const executed = await page.evaluate(() => window.__xss);
	expect(executed, `XSS ausgeführt (${context})`).toBeUndefined();
	const badNodes = await page.evaluate(() => {
		let count = 0;
		document.querySelectorAll('script').forEach((s) => { if ((s.textContent || '').includes('window.__xss')) count++; });
		document.querySelectorAll('img[onerror], svg[onload], iframe[srcdoc]').forEach((el) => {
			const attrs = (el.getAttribute('onerror') || '') + (el.getAttribute('onload') || '') + (el.getAttribute('srcdoc') || '');
			if (attrs.includes('window.__xss')) count++;
		});
		return count;
	});
	expect(badNodes, `Injizierte XSS-Elemente im DOM (${context})`).toBe(0);
}

test.describe('Sicherheit: XSS/SQLi über Admin-Parameter und gespeicherte Inhalte', () => {
	test('alle Admin-Seiten mit XSS-/SQLi-Parametern (angemeldet) testen', async ({ page }) => {
		test.setTimeout(900000);
		const keys = ['id', 'semester', 'institut', 'dozent_id', 'bereich', 'studiengang', 'search', 'q', 'filter', 'vltitel'];
		for (let idx = 0; idx < pages.length; idx++) {
			const entry = pages[idx];
			const payload = `${XSS_PAYLOADS[idx % XSS_PAYLOADS.length]} '); DROP TABLE users; --`;
			const params = new URLSearchParams();
			for (const k of keys) params.set(k, payload);
			const url = `admin?page=${entry.id}&${params.toString()}`;
			const resp = await page.goto(url, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			await assertNoXssExecution(page, `admin ${entry.file}`);
			const text = await page.locator('body').innerText().catch(() => '');
			expect(text).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL|Fatal error|Warning:|Undefined array key|Undefined variable/i);
			expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[security][admin-xss] ${pages.length} Admin-Seiten mit ${XSS_PAYLOADS.length} rotierenden XSS/SQLi-Parametern getestet`);
	});

	test('gespeichertes XSS in FAQ: Admin- und öffentliche Ansicht escapen, kein Script, Cleanup', async ({ page }) => {
		test.setTimeout(180000);
		const stamp = Date.now().toString(36);
		const frage = `E2E XSS Frage ${stamp} <img src=x onerror="window.__xss=1"><script>window.__xss=2</script>`;
		const antwort = `E2E XSS Antwort ${stamp} '); DROP TABLE users; -- <svg/onload="window.__xss=3">`;
		await gotoAdminPage(page, 'faq.php');
		const block = page.locator('tr:has(input[name="create_faq"])').first();
		await block.locator('input[name="frage"]').fill(frage);
		await block.locator('textarea[name="antwort"]').fill(antwort);
		await block.locator('input[name="wie_oft_gestellt"]').fill('1');
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			block.locator('input[type="submit"][value="Speichern"]').first().click()
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page);
		await assertNoXssExecution(page, 'FAQ admin');
		const rows = dbLookup('faq', { frage });
		expect(rows.length, 'XSS-FAQ nicht gespeichert').toBeGreaterThan(0);

		const ctx = await page.context().browser().newContext({ baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1/v/fakeuni/', storageState: { cookies: [], origins: [] } });
		const pub = await ctx.newPage();
		try {
			const resp = await pub.goto('faq', { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(pub, resp);
			await assertNoXssExecution(pub, 'FAQ public');
			const body = await pub.locator('body').innerText();
			expect(body).toContain(`E2E XSS Frage ${stamp}`);
			expect(await pub.locator('img[src="x"], svg[onload]').count()).toBe(0);
		} finally {
			await ctx.close();
		}

		await gotoAdminPage(page, 'faq.php');
		const row = page.locator(`tr:has(input[name="id"][value="${rows[0].id}"])`).first();
		const deleteBtn = row.locator('input[type="submit"][name="delete"], input[type="submit"][value="Löschen"]').first();
		if (await deleteBtn.count()) {
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				deleteBtn.click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			await confirmDeletionIfNeeded(page);
			await assertNoPhpFailure(page);
			expect(dbLookup('faq', { id: rows[0].id }).length, 'XSS-FAQ wurde nicht gelöscht').toBe(0);
		}
	});

	test('search.php und öffentliche Filter mit XSS-Payloads escapen Inhalte', async ({ page, request }) => {
		for (const payload of XSS_PAYLOADS) {
			const resp = await request.get(`search.php?term=${encodeURIComponent(payload)}`);
			expect(resp.status()).toBeLessThan(500);
			const body = await resp.text();
			expect(body).not.toMatch(/Fatal error|Warning:|Undefined array|mysqli_sql_exception/i);
			let parsed;
			try { parsed = JSON.parse(body); } catch (e) { throw new Error(`search.php liefert kein gültiges JSON für ${payload}: ${body.slice(0, 400)}`); }
			expect(Array.isArray(parsed)).toBe(true);
			for (const item of parsed) {
				expect(String(item.label || ''), 'Search-Label enthält unescaped HTML').not.toMatch(/<script|onerror=|onload=|srcdoc=/i);
			}
			for (const path of [`startseite?search=${encodeURIComponent(payload)}`, `startseite?vltitel=${encodeURIComponent(payload)}`]) {
				const r = await page.goto(path, { waitUntil: 'domcontentloaded' });
				await assertNoPhpFailure(page, r);
				await assertNoXssExecution(page, path);
			}
		}
	});
});
