const { test, expect } = require('../../fixtures');
const { assertNoPhpFailure } = require('../../helpers');

test.describe('Frontend: Grenzwerte und Chaos in Query-Parametern', () => {
	test('zu lange, leere, Unicode-, Steuer- und Zufalls-Strings in Filtern', async ({ page }) => {
		test.setTimeout(240000);
		let seed = 0x1234ABCD;
		const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
		const randomStr = (len) => {
			let s = '';
			for (let i = 0; i < len; i++) s += String.fromCharCode(1 + (rnd() % 255));
			return s;
		};
		const payloads = [
			'A'.repeat(2000),
			'',
			'   ',
			'äöüß€\u200B\u202E\u202D',
			'\u0001\u0002\u0003\u001F',
			`"'\\<>[]{}()|&$%#@!?*+-_=~^`,
			'😀𝕳𝖊𝖑𝖑𝖔',
			randomStr(80),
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
		console.log('[edge-frontend] Grenzwert-/Chaos-Payloads in 5 Query-Parametern ohne Crash verarbeitet');
	});
});
