const { test, expect } = require('../../fixtures');
const { meta, byFile, assertNoPhpFailure } = require('../../helpers');

test.describe('Admin: First-Party-JS-Integrationen', () => {
	test('Anpassen-Seite: Autorowspan, Reset-Button und Stylesheet-Reload', async ({ page }) => {
		test.setTimeout(180000);
		const resp = await page.goto(`admin?page=${byFile['anpassen.php']}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		await expect(page.locator('table.autorowspan')).toHaveCount(1);

		const rowspanned = await page.evaluate(() => {
			const cells = Array.from(document.querySelectorAll('table.autorowspan td[data-original-value]'));
			return cells.map((c) => ({ value: c.getAttribute('data-original-value'), rowspan: c.getAttribute('rowspan'), display: getComputedStyle(c).display }));
		});
		if (rowspanned.length) {
			const first = rowspanned.find((c) => c.rowspan !== null);
			expect(first, 'Autorowspan hat keine rowspan-Zelle gesetzt').toBeTruthy();
			expect(Number(first.rowspan), 'rowspan muss >= 1 sein').toBeGreaterThanOrEqual(1);
		}

		const resetButtons = page.locator('.reset_value_button');
		if (await resetButtons.count()) {
			const btn = resetButtons.first();
			const guiId = await btn.getAttribute('data-gui-id');
			const reset = await btn.getAttribute('data-reset');
			await btn.click();
			await expect(page.locator(`[id="${guiId}"]`)).toHaveValue(reset);
		}

		const beforeHref = await page.locator('link[rel="stylesheet"]').first().getAttribute('href');
		await page.evaluate(() => reloadStylesheets());
		const afterHref = await page.locator('link[rel="stylesheet"]').first().getAttribute('href');
		expect(afterHref, 'reloadStylesheets hat keinen Cache-Buster gesetzt').toMatch(/[?&]reload=\d+/);
		expect(afterHref).not.toBe(beforeHref);
		await assertNoPhpFailure(page);
	});

	test('Autosubmit: Feedback-Extraktion und unterdrückter AJAX-Autosubmit im E2E-Modus', async ({ page }) => {
		test.setTimeout(180000);
		const resp = await page.goto(`admin?page=${byFile['veranstaltungen.php']}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const results = await page.evaluate(() => {
			if (typeof autosubmit_extract_feedback !== 'function') return null;
			return {
				empty: autosubmit_extract_feedback(''),
				spans: autosubmit_extract_feedback('<span> Eins </span><span>Zwei</span>'),
				long: autosubmit_extract_feedback('<div>' + 'x'.repeat(300) + '</div>'),
				suppressed: !!window.__VVZ_E2E_SUPPRESS_AUTOSUBMIT
			};
		});
		expect(results, 'autosubmit.js nicht geladen').not.toBeNull();
		expect(results.empty).toEqual({ title: 'Gespeichert', message: '' });
		expect(results.spans).toEqual({ title: 'Gespeichert', message: 'Eins \u2022 Zwei' });
		expect(results.long.message).toMatch(/…$/);
		expect(results.long.message.length).toBeLessThanOrEqual(201);
		expect(results.suppressed, 'E2E-Autosubmit-Unterdrückung fehlt').toBe(true);

		let submitRequests = 0;
		page.on('request', (req) => {
			if (/\/submit\.php(?:\?|$)/.test(req.url())) submitRequests++;
		});
		await page.evaluate(() => {
			const el = document.querySelector('input:not([noautosubmit]), select:not([noautosubmit]), textarea:not([noautosubmit])');
			if (el) {
				$(el).trigger('change');
				el.dispatchEvent(new Event('change', { bubbles: true }));
			}
		});
		await page.waitForTimeout(400);
		expect(submitRequests, 'Autosubmit hat im E2E-Modus dennoch submit.php aufgerufen').toBe(0);
		await assertNoPhpFailure(page);
	});

	test('Globale Suche: Fokus-Zustand, Autocomplete, Escape und Enter ohne Treffer', async ({ page }) => {
		test.setTimeout(180000);
		const resp = await page.goto('admin', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const input = page.locator('#globalsearch');
		await expect(input).toBeVisible();
		await input.click();
		await expect(input).toHaveClass(/globalsearch_active/);
		await input.fill('Rollen');
		await page.waitForTimeout(350);
		const items = page.locator('.ui-autocomplete:visible .ui-menu-item');
		expect(await items.count(), 'Admin-Autocomplete liefert keinen Treffer für Rollen').toBeGreaterThan(0);
		await expect(items.first()).toContainText(/Rollen/i);
		await input.press('Escape');
		await expect(page.locator('.ui-autocomplete:visible')).toHaveCount(0);

		await input.fill(`__E2E_KEIN_TREFFER_${Date.now()}__`);
		await page.waitForTimeout(350);
		await input.press('Enter');
		await expect(page.locator('.ui-autocomplete:visible')).toHaveCount(0);
		await input.blur();
		await expect(input).not.toHaveClass(/globalsearch_active/);
		await assertNoPhpFailure(page);
	});

	test('Admin-Seite: Toast-Helfer, Nachrichten und Layout-Helfer funktionieren ohne Fehler', async ({ page }) => {
		test.setTimeout(180000);
		const resp = await page.goto('admin?page=' + byFile['welcome.php'], { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const info = await page.evaluate(() => {
			const before = document.querySelectorAll('.toast').length;
			success('E2E Toast', 'Nachricht');
			error('E2E Fehler', 'Meldung');
			return {
				before,
				after: document.querySelectorAll('.toast').length,
				hasSuccess: typeof success === 'function',
				hasError: typeof error === 'function',
				hasLog: typeof log === 'function',
				hasToggleOk: typeof toggle_ok === 'function',
				hasUnwichtig: typeof unwichtigesausblenden === 'function',
				score: scorePassword('aB3!xY9@qW2#eR4$'),
				strength: checkPassStrength('aB3!xY9@qW2#eR4$')
			};
		});
		expect(info.hasSuccess && info.hasError && info.hasLog && info.hasToggleOk && info.hasUnwichtig).toBe(true);
		expect(info.after).toBeGreaterThanOrEqual(info.before);
		expect(info.score).toBeGreaterThan(80);
		expect(info.strength).toBe('Sehr gut');
		// Toastr-Meldungen wieder entfernen, damit keine späteren Checks davon betroffen sind.
		await page.evaluate(() => { try { $('.toast').remove(); } catch (e) {} });
		await assertNoPhpFailure(page);
	});
});
