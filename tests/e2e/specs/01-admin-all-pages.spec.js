const { test, expect } = require('../fixtures');
const { pages, assertNoPhpFailure } = require('../helpers');

test.describe('Admin: alle Unterseiten', () => {
	for (const entry of pages) {
		test(`Unterseite ${entry.file} (#${entry.id}) lädt und Felder sind bedienbar`, async ({ page }) => {
			const response = await page.goto(`/admin?page=${entry.id}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, response);
			const bodyText = await page.locator('body').innerText().catch(() => '');
			expect(bodyText, `No access for ${entry.file}`).not.toContain('Sie haben keine Rechte');
			const stats = await page.evaluate(() => {
				if (!window.VVZ_E2E) return { loaded: false, fields: 0, clicked: 0 };
				const result = window.VVZ_E2E.exerciseControls();
				return { loaded: true, ...result };
			});
			expect(stats.loaded, 'E2E test-mode JS must be loaded').toBe(true);
			expect(stats.clicked).toBe(stats.fields);
			if (stats.fields > 0) {
				const actions = await page.evaluate(() => window.__VVZ_E2E_ACTIONS.length);
				expect(actions).toBeGreaterThan(0);
			}
		});
	}
});
