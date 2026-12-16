const { test, expect } = require('../../fixtures');
const { pages, meta, byFile, assertNoPhpFailure, dbQuery } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;

test.describe('Upload-Sicherheit und Datenleck-Prüfungen', () => {
	test('Logo-Upload lehnt ausführbare, HTML/SVG-, Doppelendungs-, Groß-/Kleinschreibungs- und Riesendateien ab', async ({ page }) => {
		test.setTimeout(300000);
		const big = Buffer.alloc(17 * 1024 * 1024, 0x41);
		const cases = [
			{ name: 'evil.php', mimeType: 'application/x-php', buffer: Buffer.from('<?php echo "pwn"; ?>') },
			{ name: 'EVIL.PHP', mimeType: 'application/x-php', buffer: Buffer.from('<?php echo "pwn"; ?>') },
			{ name: 'evil.phtml', mimeType: 'application/x-httpd-php', buffer: Buffer.from('<?php echo "pwn"; ?>') },
			{ name: 'evil.phar', mimeType: 'application/x-php', buffer: Buffer.from('<?php echo "pwn"; ?>') },
			{ name: 'evil.php.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('<?php echo "pwn"; ?>') },
			{ name: 'evil.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="window.__xss=1"><script>window.__xss=1</script></svg>') },
			{ name: 'evil.html', mimeType: 'text/html', buffer: Buffer.from('<script>window.__xss=1</script>') },
			{ name: 'evil.js', mimeType: 'application/javascript', buffer: Buffer.from('window.__xss=1') },
			{ name: 'too-big.png', mimeType: 'image/png', buffer: big }
		];
		for (const c of cases) {
			await page.goto(`admin?page=${byFile['anpassen.php']}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const form = page.locator('form:has(input[name="neues_logo"])').first();
			expect(await form.count(), 'Logo-Upload-Formular fehlt').toBeGreaterThan(0);
			await form.locator('input[name="neues_logo"]').setInputFiles({ name: c.name, mimeType: c.mimeType, buffer: c.buffer });
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null),
				form.locator('input[name="submit"], input[type="submit"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const text = await page.locator('body').innerText().catch(() => '');
			expect(text, `${c.name}: Upload wurde fälschlich akzeptiert`).not.toMatch(/Neues Logo hochgeladen|erfolgreich hochgeladen/i);
			expect(text, `${c.name}: keine sinnvolle Ablehnungsmeldung`).toMatch(/kein Bild|kein bild|größer als|nicht erlaubt|ungültig|Request Entity Too Large|413/i);
			expect(await page.evaluate(() => window.__xss), `${c.name}: XSS ausgeführt`).toBeUndefined();
			expect(await page.locator('img[src="x"]').count(), `${c.name}: XSS-Bild im DOM`).toBe(0);
		}
	});

	test('unauthentifizierte Multipart-Uploads auf alle Admin-Uploadformulare ändern nichts und leaken nichts', async ({ browser, page }) => {
		test.setTimeout(900000);
		const uploads = [];
		for (const p of pages) {
			await page.goto(`admin?page=${p.id}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const found = await page.evaluate(() => {
				const out = [];
				document.querySelectorAll('input[type="file"][name]').forEach((el) => out.push(el.getAttribute('name')));
				return Array.from(new Set(out));
			});
			for (const field of found) uploads.push({ page: p, field });
		}
		expect(uploads.length, 'Keine Upload-Felder gefunden').toBeGreaterThan(0);
		const tables = ['gebaeude', 'faq', 'users', 'veranstaltung', 'dozent', 'page', 'role'];
		const counts = async () => {
			const out = {};
			for (const t of tables) {
				const rows = await dbQuery(`SELECT COUNT(*) AS c FROM \`${t}\``);
				out[t] = Number(rows[0] ? rows[0].c : 0);
			}
			return out;
		};
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const req = ctx.request;
			const before = await counts();
			for (const u of uploads) {
				const resp = await req.post(`admin?page=${u.page.id}`, {
					multipart: {
						[u.field]: { name: 'e2e_unauth_upload.php', mimeType: 'application/x-php', buffer: Buffer.from('<?php echo "E2E"; ?>') }
					},
					failOnStatusCode: false,
					maxRedirects: 5
				});
				const body = await resp.text();
				expect(resp.status(), `${u.page.file}.${u.field}: HTTP-Status`).toBeLessThan(500);
				expect(body, `${u.page.file}.${u.field}: PHP/SQL/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
				expect(body, `${u.page.file}.${u.field}: Upload ohne Login akzeptiert`).not.toMatch(/erfolgreich hochgeladen|importiert|wiederhergestellt/i);
				expect(body, `${u.page.file}.${u.field}: Admin-Daten geleakt`).not.toMatch(/logout\.php|Willkommen, Admin|create_/i);
			}
			const after = await counts();
			expect(after, 'Unauth-Uploads haben DB-Daten verändert').toEqual(before);
		} finally {
			await ctx.close();
		}
	});

	test('unalauthentifizierte Suche/Admin-AJAX-Endpunkte leaken keine Admin-Seiten oder Formulardaten', async ({ browser }) => {
		test.setTimeout(300000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const req = ctx.request;
			for (const term of ['Administration', 'Rollen', 'E2E', 'Startseite', 'a', '']) {
				const resp = await req.get(`search.php?term=${encodeURIComponent(term)}`, { failOnStatusCode: false });
				const body = await resp.text();
				expect(resp.status(), `search ${term}: HTTP-Status`).toBeLessThan(500);
				expect(body, `search ${term}: PHP/SQL-Fehler`).not.toMatch(BAD_RESPONSE);
				let parsed = null;
				try { parsed = JSON.parse(body); } catch (e) {}
				if (Array.isArray(parsed)) {
					for (const item of parsed) {
						const id = String(item.id || '');
						const label = String(item.label || '');
						expect(id, `search ${term}: Admin-Link für Unangemeldete geleakt`).not.toMatch(/goto_page=admin|admin\?page=/i);
						expect(label, `search ${term}: Admin-Seite für Unangemeldete sichtbar`).not.toMatch(/Administration|Rollenverwaltung/i);
					}
				}
			}
			const targets = [
				'admin?ajax=1&stage=upload',
				'admin?ajax=1&stage=analyze',
				'admin?ajax=1&stage=commit_v2',
				'admin?page=56&ajax=1',
				'admin?page=56&stage=upload',
				'admin?page=4&stage=upload',
				'admin.php?ajax=1&stage=page_image'
			];
			for (const url of targets) {
				const resp = await req.get(url, {
					headers: { 'X-Requested-With': 'XMLHttpRequest' },
					failOnStatusCode: false,
					maxRedirects: 5
				});
				const body = await resp.text();
				expect(resp.status(), `${url}: HTTP-Status`).toBeLessThan(500);
				expect(body, `${url}: PHP/SQL/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
				expect(body, `${url}: Admin-Daten/Antwort geleakt`).not.toMatch(/logout\.php|"ok"\s*:\s*true|create_gebaeude|name="neues_logo"/i);
			}
		} finally {
			await ctx.close();
		}
	});
});
