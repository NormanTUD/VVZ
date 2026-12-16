const { test, expect } = require('../fixtures');
const { assertNoPhpFailure } = require('../helpers');

test.describe('Navigation durchklicken', () => {
	test('Admin-Menü: alle sichtbaren Menülinks wirklich anklicken', async ({ page }) => {
		await page.goto('admin', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page);
		const hrefs = await page.evaluate(() => {
			const nodes = Array.from(document.querySelectorAll('ul.topnav a.menu_link, .subnav a, .dropdown a'));
			return Array.from(new Set(nodes.map((a) => a.getAttribute('href')).filter((h) => h && /^admin(\?|$)/.test(h))));
		});
		expect(hrefs.length).toBeGreaterThan(0);
		for (const href of hrefs.slice(0, 80)) {
			await page.goto('admin', { waitUntil: 'domcontentloaded' });
			const existed = await page.evaluate((h) => Array.from(document.querySelectorAll('a[href]')).some((a) => a.getAttribute('href') === h), href);
			if (!existed) continue;
			const nav = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
			await page.evaluate((h) => {
				const el = Array.from(document.querySelectorAll('a[href]')).find((a) => a.getAttribute('href') === h);
				if (el) {
					el.scrollIntoView({ block: 'center' });
					el.click();
				}
			}, href);
			await nav;
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page);
			const text = await page.locator('body').innerText().catch(() => '');
			expect(text).not.toContain('Sie haben keine Rechte');
		}
	});

	test('Öffentliche Navigation: Links von Startseite anklicken', async ({ page }) => {
		await page.goto('startseite', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page);
		const hrefs = await page.evaluate(() => {
			const nodes = Array.from(document.querySelectorAll('header a[href], .footer_style a[href], nav a[href]'));
			return Array.from(new Set(nodes.map((a) => a.getAttribute('href')).filter((h) => h && !/^(https?:|mailto:|#|javascript:)/i.test(h))));
		});
		for (const href of hrefs.slice(0, 20)) {
			await page.goto(href, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
		}
	});
});
