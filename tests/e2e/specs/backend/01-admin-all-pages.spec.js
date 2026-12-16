const { test, expect } = require('../../fixtures');
const { pages, assertNoPhpFailure } = require('../../helpers');

const fastOrder = [
	'welcome.php', 'apache_restarts.php', 'faecher.php', 'sprachen.php', 'titel.php',
	'pruefung_zeitraum.php', 'veranstaltungstypen.php', 'pruefungstypen.php',
	'bereiche.php', 'gebaeude.php', 'institute.php', 'semester.php', 'superdozent.php',
	'sperrvermerk.php', 'default_semester.php', 'aktuelles_semester_setzen.php',
	'delete_old_data.php', 'module_ohne_pls.php', 'pl_pro_semester.php',
	'studiengang.php', 'modul.php', 'pruefungsaemter.php', 'roles.php',
	'settings.php', 'faq.php', 'newpage.php', 'edit_page_info.php', 'sperrvermerk.php',
	'veranstaltungen_nach_sperrvermerk.php', 'stundenplaene.php', 'mails.php',
	'accounts.php', 'dozenten.php', 'neuerdozent.php', 'anpassen.php'
];
function orderRank(file) {
	const i = fastOrder.indexOf(file);
	return i === -1 ? 1000 : i;
}
const orderedPages = pages.slice().sort((a, b) => orderRank(a.file) - orderRank(b.file) || a.file.localeCompare(b.file));
const stepDelay = process.env.E2E_HEADED === '1' ? Number(process.env.E2E_TEST_EXTRA_DELAY || 120) : 0;

test.describe('Admin: alle Unterseiten', () => {
	for (const entry of orderedPages) {
		test(`Unterseite ${entry.file} (#${entry.id}) lädt und Felder sind bedienbar`, async ({ page }) => {
			const response = await page.goto(`admin?page=${entry.id}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, response);
			const bodyText = await page.locator('body').innerText().catch(() => '');
			expect(bodyText, `No access for ${entry.file}`).not.toContain('Sie haben keine Rechte');
			const pageDelay = entry.isSystem ? 0 : stepDelay;
			if (pageDelay > 0) await page.waitForTimeout(pageDelay);
			await page.evaluate(({ d, skip }) => { window.__VVZ_E2E_STEP_DELAY = d; window.__VVZ_E2E_SKIP_CHECKBOXES = skip; }, { d: pageDelay, skip: !!entry.isSystem });
			const stats = await page.evaluate(async () => {
				if (!window.VVZ_E2E) return { loaded: false, fields: 0, clicked: 0 };
				const result = await window.VVZ_E2E.exerciseControls({ skipCheckboxes: !!window.__VVZ_E2E_SKIP_CHECKBOXES });
				return { loaded: true, ...result };
			});
			expect(stats.loaded, 'E2E test-mode JS must be loaded').toBe(true);
			expect(stats.clicked).toBe(stats.fields);
			const badPlaceholders = await page.locator('input[placeholder], textarea[placeholder]').evaluateAll((els) => els.map((e) => e.getAttribute('placeholder') || '').filter((p) => p && (/_/.test(p) || (/^[a-zäöüß]/.test(p) && !/^(https?:\/\/|z\.B\.|…)/.test(p)))));
			expect(badPlaceholders, `Schlechte Platzhalter auf ${entry.file}: ${JSON.stringify(badPlaceholders)}`).toEqual([]);
			await assertNoPhpFailure(page);
			if (stats.fields > 0) {
				const actions = await page.evaluate(() => window.__VVZ_E2E_ACTIONS.length);
				expect(actions).toBeGreaterThan(0);
			}
		});
	}
});
