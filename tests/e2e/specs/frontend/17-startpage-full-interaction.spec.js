const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure } = require('../../helpers');
const FILTER_START = `startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=${encodeURIComponent(meta.fake.semesterId)}&institut=${encodeURIComponent(meta.fake.instituteId)}`;

async function openFilter(page) {
	const input = page.locator('#filter_vltitel');
	if (await input.isVisible().catch(() => false)) return;
	const toggle = page.locator('#filter_toggle');
	if (await toggle.count()) await toggle.click().catch(() => {});
	await input.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
}

test.describe('Startseite: intensive Interaktion (öffentlich)', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('alle Filterfelder befüllen, Selects durchprobieren, Checkbox + Filtern klicken', async ({ page }) => {
		test.setTimeout(300000);
		await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
		await openFilter(page);
		await assertNoPhpFailure(page);

		const selectIds = ['filter_veranstaltungstyp', 'filter_pruefungstyp', 'filter_wochentag', 'filter_stunde', 'filter_dozent', 'filter_gebaeude'];
		for (const id of selectIds) {
			await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
		await openFilter(page);
			const sel = page.locator(`#${id}`);
			if (!(await sel.count())) continue;
			const opts = (await sel.locator('option').evaluateAll((os) => os.map((o) => o.value).filter((v) => v !== ''))).slice();
			if (!opts.length) continue;
			const picks = [...new Set([opts[0], opts[Math.floor(opts.length / 2)], opts[opts.length - 1]])];
			for (const val of picks) {
				await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
		await openFilter(page);
				await page.locator(`#${id}`).selectOption(String(val));
				const submit = page.locator('#filter input[type="submit"][value="Filtern"]').first();
				await Promise.all([
					page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
					submit.click()
				]);
				await page.waitForLoadState('domcontentloaded').catch(() => {});
				await assertNoPhpFailure(page);
				expect(await page.locator(`#${id}`).count()).toBeGreaterThan(0);
			}
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[startseite][filter] ${id}: ${picks.join(', ')} geklickt + geladen`);
		}

		await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
		await openFilter(page);
		await page.locator('#filter_vltitel').fill(meta.fake.veranstaltungName);
		const opal = page.locator('#filter_opal');
		if (await opal.count()) {
			if (await opal.isChecked()) await opal.uncheck();
			await opal.check();
		}
		for (const id of selectIds) {
			const sel = page.locator(`#${id}`);
			if (!(await sel.count())) continue;
			const opts = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value).filter((v) => v !== ''));
			if (opts.length) await sel.selectOption(String(opts[opts.length - 1]));
		}
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			page.locator('#filter input[type="submit"][value="Filtern"]').first().click()
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page);
		expect(await page.locator('#filter_vltitel').inputValue()).toBe(meta.fake.veranstaltungName);
	});

	test('alle sichtbaren Links/Buttons auf Startseite und Veranstaltungsdetail anklicken', async ({ page }) => {
		test.setTimeout(300000);
		await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
		await openFilter(page);
		await assertNoPhpFailure(page);
		const links = await page.evaluate(() => {
			const base = location.origin;
			const out = [];
			document.querySelectorAll('a[href]').forEach((a) => {
				if (!a.offsetParent) return;
				const href = a.getAttribute('href') || '';
				if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href)) return;
				if (/(logout|delete|löschen|initialdatensatz|new_demo_uni|reset)/i.test(href)) return;
				let abs;
				try { abs = new URL(href, location.href); } catch (e) { return; }
				if (abs.origin !== base) return;
				if (abs.href === location.href) return;
				if (!out.includes(href)) out.push(href);
			});
			return out.slice(0, 80);
		});
		for (const href of links) {
			await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
		await openFilter(page);
			const isDownload = /event_file\.php|ical\.php|[?&]download=|\/(?:export|download)|\.ics(?:\?|$)|\.pdf(?:\?|$)/i.test(href);
			const downloadPromise = isDownload ? page.waitForEvent('download', { timeout: 4000 }).catch(() => null) : null;
			const nav = isDownload ? null : page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
			await page.evaluate((h) => {
				const a = Array.from(document.querySelectorAll('a[href]')).find((el) => el.offsetParent && el.getAttribute('href') === h);
				if (a) a.click();
			}, href);
			if (downloadPromise) {
				const dl = await downloadPromise;
				if (dl) await dl.cancel().catch(() => {});
			} else {
				await nav;
			}
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page);
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[startseite][links] ${links.length} interne Links angeklickt`);

		await page.goto(`startseite?veranstaltung=${meta.fake.veranstaltungId}`, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page);
		const buttons = await page.locator('button, input[type="button"], input[type="submit"]').evaluateAll((els) => els.filter((e) => e.offsetParent && !e.disabled && !/löschen|delete|abmelden|logout/i.test((e.value || e.textContent || ''))).length);
		for (let i = 0; i < Math.min(buttons, 30); i++) {
			await page.goto(`startseite?veranstaltung=${meta.fake.veranstaltungId}`, { waitUntil: 'domcontentloaded' });
			const nav = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 3000 }).catch(() => null);
			await page.evaluate((idx) => {
				const els = Array.from(document.querySelectorAll('button, input[type="button"], input[type="submit"]')).filter((e) => e.offsetParent && !e.disabled && !/löschen|delete|abmelden|logout/i.test((e.value || e.textContent || '')));
				if (els[idx]) els[idx].click();
			}, i);
			await nav;
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page);
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[startseite][buttons] ${buttons} Buttons auf Detailseite geklickt`);
	});
});
