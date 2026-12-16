const { test, expect } = require('../fixtures');
const { assertNoPhpFailure, dbQuery } = require('../helpers');

const keys = [
	'vltitel', 'modul', 'veranstaltungstyp_id', 'wochentag', 'stunde', 'dozent',
	'gebaeude', 'pruefungstyp', 'pruefungsnummer_id', 'fakultaet', 'studiengang',
	'institut', 'semester', 'bereich', 'opal_zwingend', 'show_pruefungen'
];

test.describe('Öffentliche Filter: SQLi, XSS, kaputte Werte', () => {
	test('jeder GET-Filterwert wird sicher verarbeitet', async ({ page, request }) => {
		test.setTimeout(240000);
		for (const key of keys) {
			const payload = key === 'semester' || key === 'studiengang' || key === 'institut'
				? '1 OR 1=1'
				: `x'); DROP TABLE users; -- <script>window.__xss=1</script>`;
			const url = `startseite?${encodeURIComponent(key)}=${encodeURIComponent(payload)}`;
			const resp = await page.goto(url, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			const status = resp ? resp.status() : 200;
			expect(status, `HTTP status for ${key}`).toBeLessThan(500);
			const text = await page.locator('body').innerText().catch(() => '');
			expect(text, `SQL-Fehler bei ${key}`).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL/i);
			expect(await page.evaluate(() => window.__xss)).toBeUndefined();
			const users = await dbQuery('SHOW TABLES LIKE "users"');
			expect(users.length, `users-Tabelle nach ${key} fehlt`).toBeGreaterThan(0);
			console.log(`[filter-sqli] ${key} sicher verarbeitet`);
		}
	});

	test('valider Filter bleibt erhalten und ungültige ID stürzt nicht ab', async ({ page }) => {
		const resp = await page.goto('startseite?vltitel=E2E&wochentag=Montag&stunde=1', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		expect(await page.locator('input[name="vltitel"]').inputValue()).toBe('E2E');
		const resp2 = await page.goto('startseite?studiengang=99999999', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp2);
		const resp3 = await page.goto('startseite?semester=99999999', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp3);
	});
});
