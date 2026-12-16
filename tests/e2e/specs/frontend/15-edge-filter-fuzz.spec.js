const crypto = require('crypto');
const { test, expect } = require('../../fixtures');
const { assertNoPhpFailure } = require('../../helpers');

test.describe('Frontend: Grenzwerte und Chaos in Query-Parametern', () => {
	test('zu lange, leere, Unicode-, Steuer- und Zufalls-Strings in Filtern', async ({ page }) => {
		test.setTimeout(240000);
		const randomStr = (len) => {
			const buf = crypto.randomBytes(len);
			let s = '';
			for (const b of buf) {
				let v = b;
				if (v === 0 || v === 10 || v === 13) v = 1;
				s += String.fromCharCode(v);
			}
			return { s, hex: buf.toString('hex'), len: buf.length };
		};
		const rb = randomStr(80);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[random-bits][frontend] len=${rb.len} hex=${rb.hex}`);
		const payloads = [
			'A'.repeat(2000),
			'',
			'   ',
			'äöüß€\u200B\u202E\u202D',
			'\u0001\u0002\u0003\u001F',
			`"'\\<>[]{}()|&$%#@!?*+-_=~^`,
			'😀𝕳𝖊𝖑𝖑𝖔',
			rb.s,
			'0',
			'-999999999999999999999'
		];
		for (const key of ['vltitel', 'studiengang', 'semester', 'veranstaltung', 'dozent']) {
			for (const p of payloads) {
				const resp = await page.goto(`startseite?${encodeURIComponent(key)}=${encodeURIComponent(p)}`, { waitUntil: 'domcontentloaded' });
				await assertNoPhpFailure(page, resp);
				expect(resp ? resp.status() : 200, `HTTP status ${key}`).toBeLessThan(500);
				const text = await page.locator('body').innerText().catch(() => '');
				expect(text).not.toMatch(/SQL syntax|mysqli_sql_exception|Fatal error|Warning:/i);
			}
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log('[edge-frontend] Grenzwert-/Chaos-Payloads in 5 Query-Parametern ohne Crash verarbeitet');
	});
});
