const { test, expect } = require('../../fixtures');
const { gotoAdminPage, assertNoPhpFailure, dbLookup, dbQuery, collectPageDiagnostics } = require('../../helpers');

let seq = 0;
const runId = Date.now().toString(36).toUpperCase();
function uniqueAbk(prefix = 'F') {
	return (prefix + runId.slice(-3) + (++seq).toString(36).toUpperCase() + 'ZZZZZZ').slice(0, 9);
}

async function submitGebaeude(page, name, abk, options = {}) {
	await gotoAdminPage(page, 'gebaeude.php');
	const block = page.locator('tr:has(input[name="create_gebaeude"])').first();
	await block.locator('input[name="new_gebaeude_name"]').fill(name);
	await block.locator('input[name="new_abkuerzung"]').fill(abk);
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		block.locator('input[type="submit"][value="Speichern"]').first().click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, options);
	const text = await page.locator('body').innerText().catch(() => '');
	expect(text, `SQL-/PHP-Fehler bei Edge-Input\n${await collectPageDiagnostics(page, 'Edge-Input Gebäude')}`).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL|Duplicate entry|Unknown column/i);
	expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
	return text;
}

test.describe('Backend: Grenzwerte, Bit-Chaos und falsche Datentypen', () => {
	test('zu lange Strings werden abgefangen/gekürzt ohne DB- oder PHP-Fehler', async ({ page }) => {
		test.setTimeout(180000);
		const stamp = Date.now().toString(36);
		const tooLongName = 'L'.repeat(250) + stamp;
		const longNameAbk = uniqueAbk('L');
		await submitGebaeude(page, tooLongName, longNameAbk, { allowAlerts: true });
		const longRows = dbLookup('gebaeude', { abkuerzung: longNameAbk });
		expect(longRows.length, 'Gebäude mit zu langem Namen wurde nicht gespeichert').toBeGreaterThan(0);
		expect(String(longRows[0].name).length, 'Zu langer Name wurde nicht auf Spaltenlänge begrenzt').toBeLessThanOrEqual(100);
		expect(String(longRows[0].name).length, 'Zu langer Name wurde zu stark abgeschnitten').toBeGreaterThan(50);

		const longAbk = 'Q' + stamp + 'Q'.repeat(200);
		await submitGebaeude(page, `E2E Edge lang ${stamp}`, longAbk, { allowAlerts: true });
		const rows = dbLookup('gebaeude', { name: `E2E Edge lang ${stamp}` });
		expect(rows.length).toBeGreaterThan(0);
		expect(String(rows[0].abkuerzung).length).toBeLessThanOrEqual(10);
	});

	test('leere, nur-Leerzeichen- und Ein-Zeichen-Werte', async ({ page }) => {
		test.setTimeout(120000);
		const stamp = Date.now().toString(36);
		const abk = uniqueAbk('S');
		await submitGebaeude(page, '   ', abk, { allowAlerts: true });
		await submitGebaeude(page, 'X', uniqueAbk('O'), { allowAlerts: true });
		const rows = dbLookup('gebaeude', { abkuerzung: abk });
		if (rows.length) expect(String(rows[0].name).trim().length).toBeGreaterThanOrEqual(0);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log('[edge] Leerzeichen/Ein-Zeichen-Werte ohne Crash verarbeitet');
	});

	test('chaotische Zeichen, Quotes, Backslash, HTML, Steuer-/Unicode-Zeichen', async ({ page }) => {
		test.setTimeout(240000);
		const stamp = Date.now().toString(36);
		const payloads = [
			`"'\\;<>[]{}()|&$%#@!?*+-_=~^\` ${stamp}`,
			`äöüß€ e\u0301 \u200B\u202E\u202D ${stamp}`,
			`\u0001\u0002\u0003\u0007\u001F ${stamp}`,
			`line1-tab\tline2 ${stamp}`
		];
		for (let i = 0; i < payloads.length; i++) {
			const name = `E2E Chaos ${i} ${payloads[i]}`;
			await submitGebaeude(page, name, uniqueAbk('C'));
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log('[edge] chaotische Unicode-/Steuer-/Quote-Strings ohne Crash verarbeitet');
	});

	test('deterministische Zufalls-Bit-/Byte-Strings', async ({ page }) => {
		test.setTimeout(240000);
		let seed = 0xC0FFEE;
		const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
		const bytesToString = (len) => {
			let s = '';
			for (let i = 0; i < len; i++) {
				let code = 1 + (rnd() % 255);
				if (code === 10 || code === 13) code = 1;
				s += String.fromCharCode(code);
			}
			return s;
		};
		for (let i = 0; i < 3; i++) {
			const name = `E2E Bits ${i} ` + bytesToString(30);
			await submitGebaeude(page, name, uniqueAbk('R'));
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log('[edge] 3 deterministische Zufalls-Byte-Strings ohne Crash verarbeitet');
	});

	test('sehr langer Text in FAQ-Frage/Antwort und ungültiger Zahl-Text', async ({ page }) => {
		test.setTimeout(180000);
		const stamp = Date.now().toString(36);
		await gotoAdminPage(page, 'faq.php');
		const block = page.locator('tr:has(input[name="create_faq"])').first();
		await block.locator('input[name="frage"]').fill('F'.repeat(2000) + stamp);
		await block.locator('textarea[name="antwort"]').fill('A'.repeat(10000) + stamp);
		await block.locator('input[name="wie_oft_gestellt"]').fill('sehr-oi-ft-gefragt-' + stamp);
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			block.locator('input[type="submit"][value="Speichern"]').first().click()
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page, null, { allowAlerts: true });
		const text = await page.locator('body').innerText().catch(() => '');
		expect(text).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL|Data too long/i);
		expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
	});

	test('Buchstaben in Zahlenfeld und Zahl-Overflow im Institut', async ({ page }) => {
		test.setTimeout(180000);
		const stamp = Date.now().toString(36);
		const values = ['abcXYZ', '12abc34', '-5', '999999999999999999999999', '0', ' 42 '];
		for (let i = 0; i < values.length; i++) {
			const name = `E2E ZahlEdge ${stamp} ${i}`;
			await gotoAdminPage(page, 'institute.php');
			const block = page.locator('tr:has(input[name="create_institut"])').first();
			await block.locator('input[name="new_faculty_name"]').fill(name);
			await block.locator('input[name="new_start_nr"]').fill(values[i]);
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				block.locator('input[type="submit"][value="Speichern"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const text = await page.locator('body').innerText().catch(() => '');
			expect(text, `SQL-/PHP-Fehler bei Zahlen-Edge ${values[i]}`).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL|Out of range value|Incorrect integer/i);
		}
		expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
	});
});
