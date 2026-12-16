const crypto = require('crypto');
const { test, expect } = require('../../fixtures');
const { meta, gotoAdminPage, assertNoPhpFailure, dbLookup, dbQuery, collectPageDiagnostics, SQLI_PAYLOADS } = require('../../helpers');

function randBytes(n) {
	const buf = crypto.randomBytes(n);
	const hex = buf.toString('hex');
	const base64 = buf.toString('base64');
	let str = '';
	for (const b of buf) {
		let v = b;
		if (v === 0 || v === 10 || v === 13) v = 1;
		str += String.fromCharCode(v);
	}
	return { buf, str, hex, base64 };
}

async function submitCreate(page, file, hiddenName, values, options = {}) {
	await gotoAdminPage(page, file);
	const block = page.locator(`tr:has(input[name="${hiddenName}"])`).first();
	expect(await block.count(), `Create-Block ${hiddenName} auf ${file} fehlt`).toBeGreaterThan(0);
	for (const [name, value] of Object.entries(values)) {
		await block.locator(`[name="${name}"]`).first().fill(String(value));
	}
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		block.locator('input[type="submit"][value="Speichern"]').first().click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, options);
	const text = await page.locator('body').innerText().catch(() => '');
	expect(text, `SQL-/PHP-Fehler bei Random-Bits\n${await collectPageDiagnostics(page, 'Random-Bits ' + file)}`).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL|Fatal error|Warning:|Stack trace/i);
	expect((await dbQuery('SHOW TABLES LIKE "users"')).length).toBeGreaterThan(0);
	return text;
}

test.describe('Random-Bits-Fuzzing: Formulare und APIs', () => {
	test('Formulare: echte zufällige Bytes in Gebäude, FAQ und API-Formular einfügen', async ({ page }) => {
		test.setTimeout(240000);
		const name = randBytes(30);
		const abk = randBytes(4);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[random-bits][gebaeude] name_len=${name.buf.length} name_hex=${name.hex} name_b64=${name.base64} abk_hex=${abk.hex}`);
		await submitCreate(page, 'gebaeude.php', 'create_gebaeude', {
			new_gebaeude_name: name.str,
			new_abkuerzung: abk.str
		});
		const rows = dbLookup('gebaeude', { abkuerzung: abk.str });
		expect(rows.length, 'Random-Bits-Gebäude nicht in DB gespeichert').toBeGreaterThan(0);

		const frage = randBytes(20);
		const antwort = randBytes(80);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[random-bits][faq] frage_hex=${frage.hex} antwort_hex=${antwort.hex} antwort_sha256=${crypto.createHash('sha256').update(antwort.buf).digest('hex')}`);
		await submitCreate(page, 'faq.php', 'create_faq', {
			frage: frage.str,
			antwort: antwort.str,
			wie_oft_gestellt: '1'
		});
		const faqRows = dbLookup('faq', { frage: frage.str });
		expect(faqRows.length, 'Random-Bits-FAQ nicht in DB gespeichert').toBeGreaterThan(0);

		const ansprech = randBytes(24);
		const grund = randBytes(45);
		const email = `rb-${crypto.randomBytes(10).toString('hex')}@example.org`;
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[random-bits][admin-api] ansprech_hex=${ansprech.hex} grund_hex=${grund.hex} email=${email}`);
		await submitCreate(page, 'api.php', 'api_new', {
			ansprechpartner: ansprech.str,
			email,
			grund: grund.str
		});
		expect(dbLookup('api_auth_codes', { email }).length, 'Random-Bits-API-Eintrag nicht in DB').toBeGreaterThan(0);
	});

	test('search.php bekommt echte zufällige Byte-Strings und liefert gültiges JSON', async ({ request }) => {
		test.setTimeout(120000);
		for (let i = 0; i < 5; i++) {
			const r = randBytes(32 + i * 17);
			const url = `search.php?term=${encodeURIComponent(r.str)}`;
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[random-bits][search] i=${i} len=${r.buf.length} hex=${r.hex}`);
			const resp = await request.get(url);
			expect(resp.status(), `search.php Status bei Random-Bits ${i}`).toBeLessThan(500);
			const body = await resp.text();
			expect(body, `PHP-/SQL-Fehler in search.php bei Random-Bits ${i}`).not.toMatch(/Fatal error|Warning:|Notice:|mysqli_sql_exception|Stack trace/i);
			expect(body.trim().length, `search.php liefert leere Antwort bei Random-Bits ${i}`).toBeGreaterThan(0);
			let parsed = null;
			let parseErr = null;
			try { parsed = JSON.parse(body); } catch (e) { parseErr = e.message; }
			expect(parseErr, `search.php liefert kein gültiges JSON bei Random-Bits ${i}: ${parseErr}\nBody: ${body.slice(0, 500)}`).toBeNull();
			expect(Array.isArray(parsed), 'search.php muss ein JSON-Array liefern').toBe(true);
		}
	});

	test('api.php mit zufälligen auth_codes, Parametern und Werten', async ({ request }) => {
		test.setTimeout(180000);
		for (let i = 0; i < 4; i++) {
			const r = randBytes(24);
			const key = randBytes(8);
			const value = randBytes(24);
			const url = `api.php?auth_code=${encodeURIComponent(r.str)}&${encodeURIComponent(key.str)}=${encodeURIComponent(value.str)}`;
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[random-bits][api-invalid] i=${i} auth_hex=${r.hex} key_hex=${key.hex} val_hex=${value.hex}`);
			const resp = await request.get(url);
			expect(resp.status(), `api.php Status bei Random-Bits ${i}`).toBeLessThan(500);
			const body = await resp.text();
			expect(body, `PHP-/SQL-Fehler in api.php bei Random-Bits ${i}`).not.toMatch(/Fatal error|Warning:|Notice:|mysqli_sql_exception|Stack trace/i);
			expect(body.trim().length).toBeGreaterThan(0);
		}
		const validAuth = meta.fake.apiCode;
		const term = randBytes(28);
		const resp2 = await request.get(`api.php?auth_code=${encodeURIComponent(validAuth)}&such_veranstaltung=${encodeURIComponent(term.str)}&limit=50`);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[random-bits][api-valid] such_veranstaltung_hex=${term.hex}`);
		expect(resp2.status()).toBeLessThan(500);
		const body2 = await resp2.text();
		expect(body2).not.toMatch(/Fatal error|Warning:|Notice:|mysqli_sql_exception|Stack trace/i);
		expect(body2.trim().length).toBeGreaterThan(0);
	});

	test('ical.php, submit.php und öffentliche Endpunkte mit Random-Bits', async ({ request }) => {
		test.setTimeout(120000);
		for (let i = 0; i < 4; i++) {
			const r = randBytes(20);
			const resp = await request.get(`ical.php?veranstaltung=${encodeURIComponent(r.str)}&download=${i % 2}`);
			expect(resp.status(), `ical.php Status bei Random-Bits ${i}`).toBeLessThan(500);
			const text = await resp.text();
			expect(text).not.toMatch(/Fatal error|Warning:|Notice:|mysqli_sql_exception|Stack trace/i);
		}
		const raw = crypto.randomBytes(512);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[random-bits][submit-raw] len=${raw.length} hex=${raw.toString('hex')} sha256=${crypto.createHash('sha256').update(raw).digest('hex')}`);
		const resp = await request.post('submit.php', { data: raw, headers: { 'content-type': 'application/octet-stream' } });
		expect(resp.status(), 'submit.php darf bei rohen Random-Bits keinen Server-500 liefern').toBeLessThan(500);
		const body = await resp.text();
		expect(body, 'submit.php Rohdaten dürfen keine PHP-/SQL-Fehler auslösen').not.toMatch(/Fatal error|Warning:|Notice:|mysqli_sql_exception|Stack trace/i);
	});
});
