const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery, SQLI_PAYLOADS } = require('../../helpers');

const keys = [
	'vltitel', 'modul', 'veranstaltungstyp_id', 'wochentag', 'stunde', 'dozent',
	'gebaeude', 'pruefungstyp', 'pruefungsnummer_id', 'fakultaet', 'studiengang',
	'institut', 'semester', 'bereich', 'opal_zwingend', 'show_pruefungen'
];

async function checkFilter(page, key, payload, label) {
	const url = `startseite?${encodeURIComponent(key)}=${encodeURIComponent(payload)}`;
	const resp = await page.goto(url, { waitUntil: 'domcontentloaded' });
	await assertNoPhpFailure(page, resp);
	expect(resp ? resp.status() : 200, `HTTP status for ${label}`).toBeLessThan(500);
	const text = await page.locator('body').innerText().catch(() => '');
	expect(text, `SQL-Fehler bei ${label}`).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL/i);
	expect(text, `SQL-Fehlertext bei ${label}`).not.toMatch(/Duplicate entry|Unknown column|Fatal error/i);
	expect(await page.evaluate(() => window.__xss)).toBeUndefined();
	const users = await dbQuery('SHOW TABLES LIKE "users"');
	expect(users.length, `users-Tabelle nach ${label} fehlt`).toBeGreaterThan(0);
}

test.describe('Öffentliche Filter: SQLi-Varianten, XSS, kaputte Werte', () => {
	test('jeder GET-Filter mit rotierenden SQLi-Payloads inkl. doppelten Anführungszeichen', async ({ page }) => {
		test.setTimeout(300000);
		for (let i = 0; i < keys.length; i++) {
			const key = keys[i];
			const base = SQLI_PAYLOADS[i % SQLI_PAYLOADS.length].value;
			const payload = `${base} <script>window.__xss=1</script>`;
			await checkFilter(page, key, payload, `${key} (${SQLI_PAYLOADS[i % SQLI_PAYLOADS.length].name})`);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[filter-sqli] ${key} mit ${SQLI_PAYLOADS[i % SQLI_PAYLOADS.length].name} sicher verarbeitet`);
		}
	});

	test('alle SQLi-Payloads einzeln auf vltitel und studiengang', async ({ page }) => {
		test.setTimeout(300000);
		for (const key of ['vltitel', 'studiengang']) {
			for (const p of SQLI_PAYLOADS) {
				await checkFilter(page, key, p.value, `${key} (${p.name})`);
				if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[filter-sqli] ${key} mit ${p.name} sicher verarbeitet`);
			}
		}
	});

	test('valider Filter bleibt erhalten und ungültige ID stürzt nicht ab', async ({ page }) => {
		const filterUrl = `startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=${encodeURIComponent(meta.fake.semesterId)}&institut=${encodeURIComponent(meta.fake.instituteId)}&vltitel=E2E&wochentag=${encodeURIComponent('Mo')}&stunde=1`;
		const resp = await page.goto(filterUrl, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		expect(await page.locator('input[name="vltitel"]').inputValue()).toBe('E2E');
		const resp2 = await page.goto('startseite?studiengang=99999999', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp2);
		const resp3 = await page.goto('startseite?semester=99999999', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp3);
	});
});
