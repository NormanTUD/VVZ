const { test, expect } = require('../../fixtures');
const { assertNoPhpFailure } = require('../../helpers');

test.describe('Frontend-Navigation', () => {
	test('Öffentliche Navigation: Links von Startseite anklicken', async ({ page }) => {
		await page.goto('startseite', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page);
		const hrefs = await page.evaluate(() => {
			const nodes = Array.from(document.querySelectorAll('header a[href], .footer_style a[href], nav a[href]'));
			return Array.from(new Set(nodes.map((a) => a.getAttribute('href')).filter((h) => h && !/^(https?:|mailto:|#|javascript:)/i.test(h))));
		});
		const req = page.context().request;
		for (const href of hrefs.slice(0, 20)) {
			if (/\.(?:pdf|zip|gz|tar|xlsx?|csv|ics|docx?)(?:[?#]|$)/i.test(href) || /[?&]download=1/i.test(href)) {
				const resp = await req.get(href, { failOnStatusCode: false, maxRedirects: 5 });
				expect(resp.status(), `${href}: HTTP-Status`).toBeLessThan(500);
				continue;
			}
			await page.goto(href, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
		}
	});
});
