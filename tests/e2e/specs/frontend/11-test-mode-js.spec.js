const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure } = require('../../helpers');
const FILTER_START = `startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=${encodeURIComponent(meta.fake.semesterId)}&institut=${encodeURIComponent(meta.fake.instituteId)}`;

test.describe('Test-Modus JS', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('VVZ_E2E API suchen, finden, klicken, füllen und Overlay anzeigen', async ({ page }) => {
		const resp = await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const apiInfo = await page.evaluate(() => ({
			version: window.VVZ_E2E && window.VVZ_E2E.version,
			hasClick: typeof window.VVZ_E2E?.click === 'function',
			hasFind: typeof window.VVZ_E2E?.findByText === 'function',
			hasFill: typeof window.VVZ_E2E?.fill === 'function',
			hasExercise: typeof window.VVZ_E2E?.exerciseControls === 'function'
		}));
		expect(apiInfo.version).toBe('1.0');
		expect(apiInfo.hasClick && apiInfo.hasFind && apiInfo.hasFill && apiInfo.hasExercise).toBe(true);

		const found = await page.evaluate(() => {
			const el = window.VVZ_E2E.findByText('Vorlesungsverzeichnis');
			if (!el) return null;
			window.VVZ_E2E.overlay(el, 'test');
			return { tag: el.tagName, label: document.getElementById('vvz-e2e-cursor')?.getAttribute('data-label') };
		});
		expect(found).not.toBeNull();
		expect(found.label).toBe('test');

		const searchInput = page.locator('#filter_vltitel');
		if (!(await searchInput.isVisible().catch(() => false))) {
			await page.locator('#filter_toggle').click();
		}
		await page.evaluate((value) => window.VVZ_E2E.fill('#filter_vltitel', value), 'E2E Suche');
		expect(await searchInput.inputValue()).toBe('E2E Suche');
		await page.evaluate(() => window.VVZ_E2E.click('h1, h2, .callout, body'));
		const actions = await page.evaluate(() => window.__VVZ_E2E_ACTIONS.slice());
		expect(actions.length).toBeGreaterThanOrEqual(2);
		expect(actions.some((a) => a.type === 'click')).toBe(true);
		expect(actions.some((a) => a.type === 'fill')).toBe(true);
		expect(await page.locator('#vvz-e2e-cursor').count()).toBe(1);
		expect(await page.locator('#vvz-e2e-activity').count()).toBe(1);
	});
});
