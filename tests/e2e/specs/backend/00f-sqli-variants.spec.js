const { test, expect } = require('../../fixtures');
const { gotoAdminPage, assertNoPhpFailure, dbLookup, dbQuery, SQLI_PAYLOADS, collectPageDiagnostics } = require('../../helpers');

const stamp = Date.now().toString(36).toUpperCase();

function nextAbk(prefix = 'S', i = 0) {
	return (prefix + stamp.slice(-5) + (i + 1).toString(36).toUpperCase()).slice(0, 9);
}

async function submitGebaeudeUi(page, name, abk) {
	await gotoAdminPage(page, 'gebaeude.php');
	const block = page.locator('tr:has(input[name="create_gebaeude"])').first();
	await block.locator('input[name="new_gebaeude_name"]').fill(name);
	await block.locator('input[name="new_abkuerzung"]').fill(abk);
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		block.locator('input[type="submit"][value="Speichern"]').first().click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, { allowAlerts: true });
	const text = await page.locator('body').innerText().catch(() => '');
	expect(text, `SQL-Fehler bei SQLi-Payload\n${await collectPageDiagnostics(page, 'SQLi Formular')}`).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL|Duplicate entry|Unknown column/i);
	expect((await dbQuery('SHOW TABLES LIKE "users"')).length, 'users-Tabelle nach SQLi fehlt').toBeGreaterThan(0);
	return text;
}

async function submitGebaeudeRequest(page, name, abk) {
	const resp = await page.request.post('admin?page=4', {
		form: { create_gebaeude: '1', new_gebaeude_name: name, new_abkuerzung: abk },
		timeout: 15000
	});
	expect(resp.status(), `HTTP-Status beim SQLi-Request ${name}`).toBeLessThan(500);
	const body = await resp.text();
	expect(body, `SQL-/PHP-Fehler bei SQLi-Request ${name}`).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL|Fatal error|Warning:|Notice:|Deprecated:|Stack trace/i);
	expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
	return body;
}

test.describe('SQL-Injection-Varianten mit einfachen/doppelten Anführungszeichen', () => {
	test('alle Payloads in Textfeld inkl. ", \\, Kommentaren und UNION', async ({ page }) => {
		test.setTimeout(180000);
		// Die wichtigsten Varianten sichtbar über die echte UI (nicht alle 12 langsam einzeln).
		const uiPayloads = SQLI_PAYLOADS.slice(0, 3);
		for (let i = 0; i < uiPayloads.length; i++) {
			const p = uiPayloads[i];
			const name = `E2E SQLi ${stamp} UI${i} ${p.value}`;
			await submitGebaeudeUi(page, name, nextAbk('S', i));
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[sqli][gebaeude-ui] ${p.name} sicher verarbeitet`);
		}
		// Alle übrigen Payloads zügig per echtem POST an denselben Handler.
		for (let i = uiPayloads.length; i < SQLI_PAYLOADS.length; i++) {
			const p = SQLI_PAYLOADS[i];
			const name = `E2E SQLi ${stamp} R${i} ${p.value}`;
			await submitGebaeudeRequest(page, name, nextAbk('R', i));
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[sqli][gebaeude-request] ${p.name} sicher verarbeitet`);
		}
	});

	test('doppelte Anführungszeichen, Backslash und Kommentare in Abkürzung', async ({ page }) => {
		test.setTimeout(120000);
		const variants = [
			{ name: 'double-quote-prefix', value: 'A"' },
			{ name: 'single-quote-prefix', value: "B'" },
			{ name: 'double-or', value: 'C" OR 1' },
			{ name: 'single-or', value: "D' OR 1" },
			{ name: 'backslash-quote', value: "E\\' OR" },
			{ name: 'comment', value: 'F/* OR' }
		];
		for (let i = 0; i < variants.length; i++) {
			const v = variants[i];
			const name = `E2E SQLi Abk ${stamp} ${i} ${v.name}`;
			if (i < 2) await submitGebaeudeUi(page, name, v.value);
			else await submitGebaeudeRequest(page, name, v.value);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[sqli][gebaeude-abk] ${v.name} sicher verarbeitet`);
		}
	});

	test('SQLi im Login (doppelte + einfache Anführungszeichen) wird abgelehnt', async ({ page, browser }) => {
		test.setTimeout(120000);
		const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1/v/fakeuni/';
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const p = await ctx.newPage();
		try {
			await p.goto('admin', { waitUntil: 'domcontentloaded' });
			await p.locator('input[name="username"]').fill(`Admin" OR "1"="1' OR '1'='1`);
			await p.locator('input[name="password"]').fill(`x'); DROP TABLE users; --`);
			await Promise.all([
				p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				p.locator('input[value="Anmelden"]').click()
			]);
			await p.waitForLoadState('domcontentloaded').catch(() => {});
			const text = await p.locator('body').innerText().catch(() => '');
			expect(text).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL/i);
			expect(await p.locator('a[href="logout.php"]').count()).toBe(0);
			expect(await p.locator('input[name="username"]').count()).toBeGreaterThan(0);
			expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
		} finally {
			await ctx.close();
		}
	});
});
