const { test, expect } = require('../fixtures');
const { pages, assertNoPhpFailure } = require('../helpers');

const nonSystemPages = pages.filter((p) => !p.isSystem);

test.describe('Checkboxen systematisch bearbeiten (nicht System-Tab)', () => {
	for (const entry of nonSystemPages) {
		test(`Checkboxen auf ${entry.file}`, async ({ page }) => {
			await page.goto(`admin?page=${entry.id}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const forms = await page.evaluate(() => {
				const result = [];
				const forms = Array.from(document.querySelectorAll('form'));
				forms.forEach((form, idx) => {
					const boxes = Array.from(form.querySelectorAll('input[type="checkbox"]'));
					const checked = boxes.filter((b) => b.checked);
					if (boxes.length >= 5 && checked.length >= 1) {
						result.push({ idx, total: boxes.length, checked: checked.length });
					}
				});
				return result;
			});
			if (!forms.length) return;
			for (const f of forms.slice(0, 2)) {
				await page.goto(`admin?page=${entry.id}`, { waitUntil: 'domcontentloaded' });
				const formLoc = page.locator('form').nth(f.idx);
				const boxes = formLoc.locator('input[type="checkbox"]');
				const total = await boxes.count();
				const picks = total <= 5 ? Array.from({ length: total }, (_, i) => i) : [1, Math.floor(total / 2), total - 1];
				for (const i of Array.from(new Set(picks))) {
					const box = boxes.nth(i);
					if (await box.isChecked().catch(() => false)) await box.uncheck();
				}
				const submit = formLoc.locator('input[type="submit"]:not([name="delete"]):not([value="Löschen"]), button[type="submit"]:not([name="delete"])').first();
				if (!(await submit.count())) continue;
				await Promise.all([
					page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
					submit.click()
				]);
				await page.waitForLoadState('domcontentloaded').catch(() => {});
				await assertNoPhpFailure(page);
				const text = await page.locator('body').innerText().catch(() => '');
				expect(text).toMatch(/erfolgreich|geändert|gespeichert|existierte|konnte nicht|Fehler|warning|error/i);
			}
		});
	}
});
