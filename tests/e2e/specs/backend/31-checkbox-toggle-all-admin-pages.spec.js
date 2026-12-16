const { test, expect } = require('../../fixtures');
const { pages, assertNoPhpFailure } = require('../../helpers');

test.describe('Checkboxen auf allen Admin-Seiten: aus- und wieder einschalten', () => {
	test('jede sichtbare Checkbox wird umgeschaltet, Zustand geprüft und wiederhergestellt', async ({ page }) => {
		test.setTimeout(900000);
		let checkedTotal = 0;
		for (const p of pages) {
			const resp = await page.goto(`admin?page=${p.id}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const boxes = page.locator('input[type="checkbox"]:visible:not(:disabled)');
			const count = await boxes.count();
			for (let i = 0; i < count; i++) {
				const box = boxes.nth(i);
				const initial = await box.isChecked();
				await box.click();
				expect(await box.isChecked(), `${p.file}: Checkbox #${i} ließ sich nicht umschalten`).toBe(!initial);
				await box.click();
				expect(await box.isChecked(), `${p.file}: Checkbox #${i} ließ sich nicht zurückschalten`).toBe(initial);
				checkedTotal++;
			}
		}
		expect(checkedTotal, 'Keine sichtbaren Admin-Checkboxen gefunden').toBeGreaterThan(0);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[checkbox-toggle] ${checkedTotal} Checkboxen aus/an geschaltet`);
	});
});
