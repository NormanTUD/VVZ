const { test, expect } = require('../../fixtures');
const { gotoAdminPage, assertNoPhpFailure, dbLookup, dbQuery, collectPageDiagnostics, hasControlValue } = require('../../helpers');

async function submitCsv(page, file, hiddenName, csv, options = {}) {
	await gotoAdminPage(page, file);
	const form = page.locator(`form:has(input[name="${hiddenName}"])`).first();
	expect(await form.count(), `CSV-Formular ${hiddenName} auf ${file} fehlt`).toBeGreaterThan(0);
	await form.locator('textarea[name="csv"]').fill(csv);
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null),
		form.locator('input[type="submit"][value="Importieren"]').first().click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, options);
	const text = await page.locator('body').innerText().catch(() => '');
	expect(text, `SQL-/PHP-Fehler beim CSV-Import auf ${file}\n${await collectPageDiagnostics(page, 'CSV ' + file)}`).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL|Fatal error|Warning:|Stack trace/i);
	expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
	return text;
}

async function submitTextareaRow(page, file, textareaName, value, options = {}) {
	await gotoAdminPage(page, file);
	const row = page.locator('tr').filter({ has: page.locator(`textarea[name="${textareaName}"]`) }).first();
	expect(await row.count(), `Textarea-Zeile ${textareaName} auf ${file} fehlt`).toBeGreaterThan(0);
	await row.locator(`textarea[name="${textareaName}"]`).fill(value);
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		row.locator('input[type="submit"][value="Speichern"]').first().click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, options);
	const text = await page.locator('body').innerText().catch(() => '');
	expect(text).not.toMatch(/SQL syntax|mysqli_sql_exception|Fatal error|Warning:|Stack trace/i);
}

async function hiddenForTextarea(page, textareaName, hiddenName) {
	return page.evaluate(({ textareaName, hiddenName }) => {
		const control = document.querySelector(`textarea[name="${textareaName}"]`);
		if (!control) return null;
		const form = control.form;
		const inputs = Array.from(document.querySelectorAll('input')).filter((i) => i.getAttribute('name') === hiddenName && (!form || i.form === form));
		if (inputs.length) return inputs[0].value;
		const first = document.querySelector(`input[name="${hiddenName}"]`);
		return first ? first.value : null;
	}, { textareaName, hiddenName });
}

test.describe('CSV-Importe und große Textareas: Fehlerdaten, Injection, XSS, Größe', () => {
	test('Gebäude-CSV: leer/kaputt, SQLi/XSS, valide, riesiger Text', async ({ page }) => {
		test.setTimeout(300000);
		const stamp = Date.now().toString(36);

		let text = await submitCsv(page, 'gebaeude.php', 'import_gebaeude_from_csv', '', { allowAlerts: true });
		expect(text).not.toMatch(/Fatal error|Stack trace/i);

		text = await submitCsv(page, 'gebaeude.php', 'import_gebaeude_from_csv', `,\n,\n";'); DROP TABLE users; --\n`, { allowAlerts: true });
		expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);

		const validName = `E2E CSV Gebäude ${stamp}`;
		const validAbk = `C${stamp.slice(-7).toUpperCase()}`.slice(0, 10);
		text = await submitCsv(page, 'gebaeude.php', 'import_gebaeude_from_csv', `gebaeude_name,gebaeude_abkuerzung\n${validName},${validAbk}\n`);
		expect(dbLookup('gebaeude', { name: validName }).length, 'Valider CSV-Import nicht in DB').toBeGreaterThan(0);

		const xss = `E2E CSV XSS ${stamp} <script>window.__xss=1</script>`;
		text = await submitCsv(page, 'gebaeude.php', 'import_gebaeude_from_csv', `gebaeude_name,gebaeude_abkuerzung\n${xss},X${stamp.slice(-7).toUpperCase()}\n"E2E SQLi ${stamp}'); DROP TABLE users; --",Y${stamp.slice(-7).toUpperCase()}\n`, { allowAlerts: true });
		expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
		expect(await page.evaluate(() => window.__xss)).toBeUndefined();
		const hasInjectedScript = await page.evaluate(() => Array.from(document.scripts).some((s) => (s.textContent || '').includes('window.__xss=1')));
		expect(hasInjectedScript, 'CSV-XSS wurde als Script eingebunden').toBe(false);

		const hugeCsv = `gebaeude_name,gebaeude_abkuerzung\n${'X'.repeat(20000)}${stamp},Z${stamp.slice(-7).toUpperCase()}\n`;
		text = await submitCsv(page, 'gebaeude.php', 'import_gebaeude_from_csv', hugeCsv, { allowAlerts: true });
		expect(text).not.toMatch(/SQL syntax|mysqli_sql_exception/i);
	});

	test('Bereiche-CSV: leer, SQLi/XSS, valide + DB', async ({ page }) => {
		test.setTimeout(240000);
		const stamp = Date.now().toString(36);
		let text = await submitCsv(page, 'bereiche.php', 'import_bereiche_from_csv', '', { allowAlerts: true });
		expect(text).not.toMatch(/Fatal error|Stack trace/i);
		const name = `E2E CSV Bereich ${stamp}`;
		text = await submitCsv(page, 'bereiche.php', 'import_bereiche_from_csv', `bereich_name\n${name}\n`);
		expect(dbLookup('bereich', { name }).length, 'CSV-Bereich nicht in DB').toBeGreaterThan(0);
		text = await submitCsv(page, 'bereiche.php', 'import_bereiche_from_csv', `bereich_name\n"E2E Bereich SQLi ${stamp}'); DROP TABLE users; --"\n<script>window.__xss=1</script> ${stamp}\n`, { allowAlerts: true });
		expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
		expect(await page.evaluate(() => window.__xss)).toBeUndefined();
	});

	test('Seiteninfo, Hinweis und Seitentext: sehr große Textareas, SQLi/XSS, Reload + DB + Restore', async ({ page }) => {
		test.setTimeout(300000);
		const huge = `E2E Großtext äöüß€ ${Date.now().toString(36)}\n<script>window.__xss=1</script>\n'); DROP TABLE users; --\n` + 'A'.repeat(18000);
		for (const cfg of [
			{ ta: 'info', hidden: 'id', table: 'page_info', col: 'info', max: 1000 },
			{ ta: 'hinweis', hidden: 'page_id', table: 'hinweise', col: 'hinweis', max: 65535 },
			{ ta: 'text', hidden: 'page_id', table: 'seitentext', col: 'text', max: 10000 }
		]) {
			await gotoAdminPage(page, 'edit_page_info.php');
			const id = await hiddenForTextarea(page, cfg.ta, cfg.hidden);
			expect(id, `Page-ID für ${cfg.ta} nicht gefunden`).not.toBeNull();
			const oldRows = dbLookup(cfg.table, { page_id: id });
			const original = oldRows.length ? String(oldRows[0][cfg.col]) : '';
			await submitTextareaRow(page, 'edit_page_info.php', cfg.ta, huge, { allowAlerts: true });
			const rows = dbLookup(cfg.table, { page_id: id });
			expect(rows.length, `${cfg.table} Eintrag fehlt nach Speichern`).toBeGreaterThan(0);
			const stored = String(rows[0][cfg.col] ?? '');
			expect(stored, `${cfg.table}.${cfg.col} leer nach Speichern`).not.toBe('');
			expect(Buffer.byteLength(stored, 'utf8'), `${cfg.table}.${cfg.col} überschreitet Spaltenlänge`).toBeLessThanOrEqual(cfg.max);
			expect(stored, `${cfg.table}.${cfg.col} Anfang nicht gespeichert`).toContain('E2E Großtext');
			await gotoAdminPage(page, 'edit_page_info.php');
			expect(await hasControlValue(page, stored), `${cfg.table} großer Text nicht nach Reload sichtbar`).toBe(true);
			expect(await page.evaluate(() => window.__xss)).toBeUndefined();
			expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
			if (cfg.table === 'hinweise' && (!oldRows.length || original === '')) {
				await dbQuery(`DELETE FROM hinweise WHERE page_id = ${Number(id)}`);
				expect(dbLookup('hinweise', { page_id: id }).length).toBe(0);
			} else {
				await submitTextareaRow(page, 'edit_page_info.php', cfg.ta, original);
				const restored = dbLookup(cfg.table, { page_id: id });
				if (oldRows.length) expect(String(restored[0][cfg.col])).toBe(original);
			}
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[large-textarea][${cfg.table}] Eingabe ${huge.length} Zeichen, gespeichert ${stored.length} Zeichen (max ${cfg.max}), Reload + DB + Restore OK`);
		}
	});
});
